import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudentDisplayNames, getStudentFullName, shortenStudentName } from './studentNames.js';

test('middle names are left out, however the name is split between the two fields', () => {
    assert.equal(shortenStudentName('Abdulilah Hasan Musa'), 'Abdulilah Musa');
    assert.equal(shortenStudentName('Mariam Adel Samir Fathy'), 'Mariam Fathy');
    assert.equal(shortenStudentName('Lina Saad'), 'Lina Saad');
    assert.equal(shortenStudentName('Lina'), 'Lina');
    assert.equal(getStudentFullName({ firstName: ' Abdulilah  Hasan', lastName: 'Musa ' }), 'Abdulilah Hasan Musa');
    assert.equal(getStudentFullName({ firstName: 'Lina' }), 'Lina');
});

test('name parts that belong together stay together', () => {
    const cases = {
        'Abdul Rahman Khaled Nasser': 'Abdul Rahman Nasser',
        'Omar Khaled Al Harbi': 'Omar Al Harbi',
        'Sara Adel El Masry': 'Sara El Masry',
        'Yusuf Omar Abu Bakr': 'Yusuf Abu Bakr',
        'Adam Karim Ben Salah': 'Adam Ben Salah',
        'Abd Al Rahman Adel Hassan': 'Abd Al Rahman Hassan',
        'Nour Al Din Adel Hassan': 'Nour Al Din Hassan',
        'Omar Al-Harbi': 'Omar Al-Harbi',
        'عبد الرحمن خالد الحربي': 'عبد الرحمن الحربي',
        'نور الدين خالد أبو بكر': 'نور الدين أبو بكر'
    };
    for (const [full, short] of Object.entries(cases)) assert.equal(shortenStudentName(full), short);
    assert.equal(shortenStudentName('Abdul Rahman Nasser'), 'Abdul Rahman Nasser');
});

test('students with the same short name both keep their full names', () => {
    const names = buildStudentDisplayNames([
        { _id: 'a', firstName: 'Omar', lastName: 'Khaled Saleh' },
        { _id: 'b', firstName: 'omar Tarek', lastName: 'Saleh' },
        { _id: 'c', firstName: 'Huda', lastName: 'Sami Nabil' }
    ]);
    assert.equal(names.get('a'), 'Omar Khaled Saleh');
    assert.equal(names.get('b'), 'omar Tarek Saleh');
    assert.equal(names.get('c'), 'Huda Nabil');
});
