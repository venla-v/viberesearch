import { fireEvent, render, screen } from '@testing-library/react-native';
import '../src/i18n';
import { SetRow } from '../src/components/SetRow';

const set = { id: 's1', workoutExerciseId: 'we', position: 0, reps: 5, weightKg: 100, completed: false };

describe('SetRow (FR-9, FR-10, FR-19, NFR-1)', () => {
  it('shows pre-filled values and completes the set with one tap', async () => {
    const onChange = jest.fn();
    await render(<SetRow set={set} index={0} unit="kg" previous={{ reps: 5, weightKg: 100 }} records={[]} onChange={onChange} onDelete={jest.fn()} />);
    expect(screen.getByLabelText('Set 1 weight in kg').props.value).toBe('100');
    expect(screen.getByLabelText('Set 1 reps').props.value).toBe('5');
    await fireEvent.press(screen.getByLabelText('Set 1 done'));
    expect(onChange).toHaveBeenCalledWith('s1', { weightKg: 100, reps: 5, completed: true });
  });

  it('saves edited values in the chosen unit as kilograms', async () => {
    const onChange = jest.fn();
    await render(<SetRow set={set} index={0} unit="lb" records={[]} onChange={onChange} onDelete={jest.fn()} />);
    expect(screen.getByLabelText('Set 1 weight in lb').props.value).toBe('220.46');
    await fireEvent.changeText(screen.getByLabelText('Set 1 weight in lb'), '225');
    await fireEvent.changeText(screen.getByLabelText('Set 1 reps'), '3');
    await fireEvent.press(screen.getByLabelText('Set 1 done'));
    const patch = onChange.mock.calls[0][1];
    expect(patch.reps).toBe(3);
    expect(patch.weightKg).toBeCloseTo(102.058, 2);
  });

  it('ignores invalid input instead of saving garbage', async () => {
    const onChange = jest.fn();
    await render(<SetRow set={set} index={0} unit="kg" records={[]} onChange={onChange} onDelete={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('Set 1 reps'), 'abc');
    await fireEvent.press(screen.getByLabelText('Set 1 done'));
    expect(onChange).toHaveBeenCalledWith('s1', { weightKg: 100, reps: 5, completed: true });
  });

  it('announces a new record in text, not only colour (FR-20, NFR-6)', async () => {
    await render(<SetRow set={{ ...set, completed: true }} index={0} unit="kg" records={['weight']} onChange={jest.fn()} onDelete={jest.fn()} />);
    expect(screen.getByText(/New record: heaviest weight/)).toBeTruthy();
  });

  it('offers delete as an accessibility action', async () => {
    const onDelete = jest.fn();
    await render(<SetRow set={set} index={0} unit="kg" records={[]} onChange={jest.fn()} onDelete={onDelete} />);
    await fireEvent(screen.getByHintText('Long press to delete this set'), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(onDelete).toHaveBeenCalledWith('s1');
  });
});
