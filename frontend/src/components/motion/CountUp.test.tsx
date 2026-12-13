import { render, screen } from '@test-utils';
import { CountUp, numberPart, writeNumber } from './CountUp';

describe('CountUp', () => {
  it('finds the number of a figure as the language writes it', () => {
    expect(numberPart('98.6%', 'en-US')).toMatchObject({ value: 98.6, decimals: 1, after: '%' });
    expect(numberPart('98,6 %', 'de-DE')).toMatchObject({ value: 98.6, decimals: 1, after: ' %' });
    expect(numberPart('1,290 rows', 'en-US')).toMatchObject({ value: 1290, group: ',' });
    expect(numberPart('0,0604', 'de-DE')).toMatchObject({ value: 0.0604, decimals: 4 });
    expect(numberPart('R² 0.91', 'en-US')).toMatchObject({ value: 0.91, before: 'R² ' });
    expect(numberPart('–', 'en-US')).toBeNull();
  });

  it('writes the numbers on the way in the same format', () => {
    const de = numberPart('12.345,6 Zeilen', 'de-DE')!;
    expect(writeNumber(de, 0)).toBe('0,0 Zeilen');
    expect(writeNumber(de, 2345.04)).toBe('2.345,0 Zeilen');
    expect(writeNumber(de, de.value)).toBe('12.345,6 Zeilen');
    const en = numberPart('98.6%', 'en-US')!;
    expect(writeNumber(en, 49.31)).toBe('49.3%');
  });

  it('shows the value at once where it cannot count (here: no IntersectionObserver)', () => {
    render(<CountUp value="98.6%" />);
    expect(screen.getByText('98.6%')).toBeInTheDocument();
  });
});
