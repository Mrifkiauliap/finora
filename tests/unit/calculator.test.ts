import { describe, expect, it } from 'vitest';
import {
  evaluateCalculatorExpression,
  formatCalculatorExpressionDisplay,
} from '@/domain/calculator';
import { MAX_IDR_AMOUNT } from '@/domain/constants';

describe('Calculator Keypad Evaluator (Pure & CSP-Safe)', () => {
  it('evaluates basic arithmetic with standard operator precedence', () => {
    expect(evaluateCalculatorExpression('25000+15000')).toEqual({ ok: true, value: 40_000 });
    expect(evaluateCalculatorExpression('10000+5000*2')).toEqual({ ok: true, value: 20_000 });
    expect(evaluateCalculatorExpression('100000-35000/2')).toEqual({ ok: true, value: 82_500 });
    expect(evaluateCalculatorExpression('15000×3')).toEqual({ ok: true, value: 45_000 });
    expect(evaluateCalculatorExpression('50000÷4')).toEqual({ ok: true, value: 12_500 });
  });

  it('handles trailing operators, rounding, and clamping cleanly', () => {
    expect(evaluateCalculatorExpression('50000+')).toEqual({ ok: true, value: 50_000 });
    expect(evaluateCalculatorExpression('10000/3')).toEqual({ ok: true, value: 3_333 });
    expect(evaluateCalculatorExpression('5000-12000')).toEqual({ ok: true, value: 0 });
    expect(evaluateCalculatorExpression('999999999999*2')).toEqual({
      ok: true,
      value: MAX_IDR_AMOUNT,
    });
  });

  it('rejects division by zero and empty input defaults to 0', () => {
    expect(evaluateCalculatorExpression('')).toEqual({ ok: true, value: 0 });
    const divZero = evaluateCalculatorExpression('25000/0');
    expect(divZero.ok).toBe(false);
  });

  it('formats expressions with Indonesian thousands separators and readable operators', () => {
    expect(formatCalculatorExpressionDisplay('25000+15000*2')).toBe(
      '25.000 + 15.000 × 2'
    );
    expect(formatCalculatorExpressionDisplay('100000/4-5000')).toBe(
      '100.000 ÷ 4 − 5.000'
    );
  });
});
