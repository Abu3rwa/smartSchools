import assert from 'node:assert/strict';
import test from 'node:test';
import { createCurriculumAiImportService } from '../services/curriculum/curriculumAiImportService.js';

const buildUpload = (overrides = {}) => ({
    buffer: Buffer.from('Unit 1: Fractions\nWeek 1: halves and quarters\n', 'utf8'),
    mimetype: 'text/plain',
    originalname: 'grade5-map.txt',
    size: 44,
    ...overrides
});

const buildRequest = () => ({
    schoolId: 'school-1',
    user: { _id: 'user-1' }
});

const buildMap = () => ({
    _id: 'map-1',
    status: 'draft',
    title: 'Grade 5 Math',
    academicYear: '2026-2027',
    grade: '5',
    templateKey: ''
});

const buildRepository = () => {
    const created = { sources: [], jobs: [] };
    const repository = {
        createCurriculumSourceDocument: async (payload) => {
            const doc = { ...payload, _id: `source-${created.sources.length + 1}` };
            created.sources.push(doc);
            return doc;
        },
        createCurriculumImportJob: async (payload) => {
            const doc = { ...payload, _id: `job-${created.jobs.length + 1}` };
            created.jobs.push(doc);
            return doc;
        }
    };
    return { repository, created };
};

const buildStorage = (overrides = {}) => ({
    uploadPrivateFile: async () => ({ fileRef: 'gs://bucket/source.txt', storagePath: 'schools/source.txt' }),
    downloadFile: async () => {
        throw new Error('downloadFile should not be called');
    },
    ...overrides
});

const disabledError = () => Object.assign(
    new Error('File uploads are disabled (FIREBASE_UPLOAD_ENABLED=false).'),
    { code: 'FIREBASE_UPLOAD_DISABLED', statusCode: 503 }
);

test('upload parses text inline when object storage is disabled', async () => {
    const { repository, created } = buildRepository();
    const storage = buildStorage({
        uploadPrivateFile: async () => { throw disabledError(); }
    });
    const service = createCurriculumAiImportService({ repository, storage });

    await service.createUploadSourceAndJob({
        req: buildRequest(),
        map: buildMap(),
        settings: { ai: {} },
        file: buildUpload()
    });

    const [source] = created.sources;
    assert.equal(source.parseStatus, 'parsed');
    assert.equal(source.fileRef, '');
    assert.equal(source.storagePath, '');
    assert.match(source.extractedText, /Unit 1: Fractions/);
    assert.equal(source.metadata.storageDisabled, true);
    assert.equal(created.jobs[0].status, 'queued');
});

test('upload still stores the original file when uploads are enabled', async () => {
    const { repository, created } = buildRepository();
    const service = createCurriculumAiImportService({ repository, storage: buildStorage() });

    await service.createUploadSourceAndJob({
        req: buildRequest(),
        map: buildMap(),
        settings: { ai: {} },
        file: buildUpload()
    });

    const [source] = created.sources;
    assert.equal(source.parseStatus, 'pending');
    assert.equal(source.fileRef, 'gs://bucket/source.txt');
    assert.equal(source.extractedText, '');
    assert.equal(created.jobs[0].status, 'queued');
});

test('other storage errors are not swallowed', async () => {
    const { repository, created } = buildRepository();
    const storage = buildStorage({
        uploadPrivateFile: async () => { throw Object.assign(new Error('bucket missing'), { code: 'STORAGE_MISSING' }); }
    });
    const service = createCurriculumAiImportService({ repository, storage });

    await assert.rejects(
        service.createUploadSourceAndJob({
            req: buildRequest(),
            map: buildMap(),
            settings: { ai: {} },
            file: buildUpload()
        }),
        /bucket missing/
    );
    assert.equal(created.sources.length, 0);
    assert.equal(created.jobs.length, 0);
});

test('the job runs from stored text without downloading from storage', async () => {
    const sourceDocument = {
        _id: 'source-1',
        school: 'school-1',
        mapId: 'map-1',
        sourceType: 'upload',
        mimeType: 'text/plain',
        fileRef: '',
        storagePath: '',
        parseStatus: 'parsed',
        extractedText: 'Unit 1: Fractions\nWeek 1: halves and quarters',
        metadata: { storageDisabled: true }
    };
    const job = {
        _id: 'job-1',
        school: 'school-1',
        mapId: 'map-1',
        requestedBy: 'user-1',
        sourceDocumentId: sourceDocument,
        status: 'queued',
        stage: 'queued',
        metadata: {}
    };
    const repository = {
        findCurriculumImportJobById: async () => job,
        saveCurriculumSourceDocument: async (doc) => doc,
        saveCurriculumImportJob: async (doc) => doc,
        findCurriculumMapById: async () => buildMap(),
        findSchoolById: async () => ({ settings: { curriculum: {} } })
    };
    const aiClient = {
        generateStructuredJson: async () => ({
            parsed: { sections: [{ title: 'Unit 1', items: [{ title: 'Week 1' }] }] },
            tokenUsage: { input: 0, output: 0, total: 0 },
            modelName: 'fake-model'
        })
    };
    const service = createCurriculumAiImportService({
        repository,
        storage: buildStorage(),
        aiClient
    });

    const result = await service.processClaimedJob({ _id: 'job-1' });

    assert.equal(result.status, 'completed');
    assert.equal(result.suggestedSections.length, 1);
    assert.equal(result.suggestedSections[0].items.length, 1);
    assert.equal(sourceDocument.parseStatus, 'parsed');
});
