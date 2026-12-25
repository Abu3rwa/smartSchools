import test from 'node:test';
import assert from 'node:assert/strict';

import service from '../services/standardsPracticeAiService.js';

const standard = { code: 'ELA.5.L.1.A', name: 'Conjunctions', description: 'Explain the function of conjunctions.', gradeLevel: 5 };
const questionMemory = service._buildQuestionMemory({ previousQuestions: ['Which word joins the ideas in "I ran, but I was late"?'] });
const base = { standard, subjectName: 'English', difficulty: 'easy', recentAttempts: [], questionMemory };

for (const [name, prompt] of [
    ['main prompt', service._buildGeneratePrompt({ ...base, questionType: 'multiple_choice' })],
    ['true/false prompt', service._buildTrueFalsePairPrompt(base)]
]) {
    test(`${name}: tests the skill in use, in plain words, and knows the earlier questions`, () => {
        assert.match(prompt, /Never mention a standard, its code, its name or its description/);
        assert.match(prompt, /put a real, short sentence in the question/);
        assert.match(prompt, /"Conjunctions are mainly used to\.\.\."/);
        assert.match(prompt, /English language learners/);
        assert.match(prompt, /believable mistake/);
        assert.match(prompt, /1\. Which word joins the ideas in "I ran, but I was late"\?/);
    });
}
