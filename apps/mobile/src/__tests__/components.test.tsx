import { render, screen } from '@testing-library/react-native';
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
