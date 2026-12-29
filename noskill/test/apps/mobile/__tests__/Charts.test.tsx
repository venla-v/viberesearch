import { render, screen, fireEvent } from '@testing-library/react-native';
import '../src/i18n';
import { LineChart } from '../src/components/Charts';

describe('charts are accessible (NFR-6)', () => {
  it('exposes a text summary and a value list', async () => {
    await render(
      <LineChart
        unit="kg"
        summary="Line chart of squat"
        series={[{ label: 'Top set', points: [{ t: Date.UTC(2026, 0, 1), value: 100 }, { t: Date.UTC(2026, 0, 8), value: 105 }] }]}
      />,
    );
    expect(screen.getByLabelText('Line chart of squat')).toBeTruthy();
    await fireEvent.press(screen.getByText('Show values as a list'));
    expect(screen.getByText(/Top set: 105 kg/)).toBeTruthy();
  });
});
