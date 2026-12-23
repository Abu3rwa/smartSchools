import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { printHtml } from '../../../../utils/printDocument';
import {
    buildStandardsCsv,
    buildStandardsExportFileName,
    buildStandardsPrintHtml
} from '../utils/standardsExport';

const downloadCsv = (csv, fileName) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const useStandardsExport = (standards) => {
    const { t, i18n } = useTranslation(['standards']);
    const [printing, setPrinting] = useState(false);

    const handleExportCsv = () => {
        try {
            downloadCsv(buildStandardsCsv(standards), buildStandardsExportFileName());
            toast.success(t('standards:export.done', { count: standards.length }));
        } catch (error) {
            console.error('Failed to export standards:', error);
            toast.error(t('standards:export.failed'));
        }
    };

    const handlePrint = async () => {
        setPrinting(true);
        try {
            await printHtml(buildStandardsPrintHtml({
                standards,
                title: t('standards:header.title'),
                summary: t('standards:export.printSummary', {
                    count: standards.length,
                    date: new Date().toLocaleDateString(i18n.language)
                }),
                language: i18n.language,
                direction: i18n.dir(),
                columns: [
                    { label: t('standards:list.columns.code'), value: (standard) => standard.code },
                    { label: t('standards:list.columns.name'), value: (standard) => standard.name },
                    { label: t('standards:list.columns.description'), value: (standard) => standard.description },
                    { label: t('standards:list.columns.subject'), value: (standard) => standard.subject?.name },
                    { label: t('standards:list.columns.grade'), value: (standard) => standard.gradeLevel },
                    { label: t('standards:list.columns.category'), value: (standard) => standard.category }
                ]
            }));
        } catch (error) {
            console.error('Failed to print standards:', error);
            toast.error(t('standards:export.failed'));
        } finally {
            setPrinting(false);
        }
    };

    return { handleExportCsv, handlePrint, printing };
};

export default useStandardsExport;
