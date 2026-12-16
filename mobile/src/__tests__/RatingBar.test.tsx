import { fireEvent, render, screen } from '@testing-library/react-native';
import { RatingBar } from '@/features/posts/RatingBar';

describe('<RatingBar />', () => {
  it('hides the community score until the viewer rates', async () => {
    await render(<RatingBar myRating={null} avg={3.45} count={1000} dist={[100, 150, 200, 300, 250]} onRate={() => {}} />);
    expect(screen.queryByText('3.45')).toBeNull();
    expect(screen.getByText('How strong is this take?')).toBeTruthy();
  });
  it('reveals average, count and label after rating', async () => {
    await render(<RatingBar myRating={4} avg={3.45} count={1000} dist={[100, 150, 200, 300, 250]} onRate={() => {}} expanded />);
    expect(screen.getByText('3.45')).toBeTruthy();
    expect(screen.getByText('1K ratings')).toBeTruthy();
    expect(screen.getByText('You: Strong Take')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
  });
  it('calls onRate with the tapped value', async () => {
    const onRate = jest.fn();
    await render(<RatingBar myRating={null} avg={null} count={0} dist={[0, 0, 0, 0, 0]} onRate={onRate} />);
    await fireEvent.press(screen.getByLabelText('5: Brilliant Take'));
    expect(onRate).toHaveBeenCalledWith(5);
  });
  it('is disabled on your own take', async () => {
    const onRate = jest.fn();
    await render(<RatingBar myRating={null} avg={4} count={3} dist={[0, 0, 0, 3, 0]} disabled onRate={onRate} />);
    await fireEvent.press(screen.getByLabelText('1: Terrible Take'));
    expect(onRate).not.toHaveBeenCalled();
    expect(screen.getByText('Your take')).toBeTruthy();
  });
});
