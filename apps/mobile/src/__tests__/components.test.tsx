import { render, screen, fireEvent } from '@testing-library/react-native';
import { DateField } from '@/components/date-field';
import { Field } from '@/components/field';
import { Badge } from '@/components/ui';

test('Field shows its error directly under the input, announced as an alert', async () => {
  await render(<Field label="رقم الجوال" value="" onChangeText={() => {}} error="رقم الجوال غير صالح" />);
  expect(screen.getByLabelText('رقم الجوال')).toBeTruthy();
  expect(screen.getByRole('alert')).toHaveTextContent('⚠ رقم الجوال غير صالح');
});

test('Field shows a hint when there is no error', async () => {
  await render(<Field label="تاريخ الميلاد" value="" onChangeText={() => {}} hint="ضروري لحساب اليتم" />);
  expect(screen.getByText('ضروري لحساب اليتم')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('status badges always carry a word, not colour alone', async () => {
  await render(<Badge kind="unsponsored" />);
  expect(screen.getByText('غير مكفول')).toBeTruthy();
  expect(screen.getByLabelText('غير مكفول')).toBeTruthy();
});

test('DateField emits YYYY-MM-DD only when day, month and year are chosen, and clamps the day to the month', async () => {
  const onChange = jest.fn();
  await render(<DateField label="تاريخ ميلادك" value="" onChange={onChange} testID="d" />);
  await fireEvent.press(screen.getByTestId('d-day')); await fireEvent.press(screen.getByTestId('d-opt-31'));
  expect(onChange).toHaveBeenLastCalledWith('');
  await fireEvent.press(screen.getByTestId('d-year')); await fireEvent.press(screen.getByTestId('d-opt-1988'));
  expect(onChange).toHaveBeenLastCalledWith('');
  await fireEvent.press(screen.getByTestId('d-month')); await fireEvent.press(screen.getByTestId('d-opt-2'));
  expect(onChange).toHaveBeenLastCalledWith('1988-02-29'); // 31 clamped to February 1988 (leap year)
});
