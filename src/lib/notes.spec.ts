import { describe, expect, it } from 'vitest';
import { customExerciseKey, hasStrengthValues, isValidTopic, topicLabel } from './notes.ts';

describe('Notiz-Themen', () => {
	it('feste und eigene Übungen', () => {
		expect(customExerciseKey('  Bulgarian  Split Squats ')).toBe('custom:Bulgarian Split Squats');
		expect(customExerciseKey('x')).toBeNull();
		expect(hasStrengthValues('squats')).toBe(true);
		expect(hasStrengthValues('custom:Dips')).toBe(true);
		expect(hasStrengthValues('sonstiges')).toBe(false);
		expect(hasStrengthValues('custom: Dips')).toBe(false);
		expect(isValidTopic('kraft', 'custom:Dips')).toBe(true);
		expect(isValidTopic('wand', 'custom:Dips')).toBe(false);
		expect(topicLabel('kraft', 'custom:Dips')).toBe('Dips');
		expect(topicLabel('wand', 'leiter')).toBe('Leiter');
	});
});
