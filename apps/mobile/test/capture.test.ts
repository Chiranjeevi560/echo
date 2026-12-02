import { capture, parseShare } from '../src/capture';

describe('parseShare: what apps actually send', () => {
  it.each([
    [{ text: 'Husn by Anuv Jain https://open.spotify.com/track/abc?si=1' }, { url: 'https://open.spotify.com/track/abc?si=1', title: 'Husn by Anuv Jain' }],
    [{ text: 'https://youtu.be/xyz', title: 'Lofi set' }, { url: 'https://youtu.be/xyz', title: 'Lofi set' }],
    [{ url: 'https://letterboxd.com/film/past-lives/', text: '“Past Lives” on Letterboxd' }, { url: 'https://letterboxd.com/film/past-lives/', title: 'Past Lives” on Letterboxd' }],
    [{ text: 'Check this out: https://netflix.com/title/1).' }, { url: 'https://netflix.com/title/1', title: 'Check this out' }],
  ])('%o', (input, out) => expect(parseShare(input)).toEqual(out));
  it.each([[{ text: 'no link here' }], [{ text: 'http://insecure.example/a', title: 'x' }], [{ text: 'https://only-a-link.com/a' }], [{}]])('needs a title and an https link: %o', (input) => {
    expect(parseShare(input)).toBeNull();
  });
  it('caps titles at 200 characters', () => expect(parseShare({ url: 'https://a.co/x', title: 'x'.repeat(300) })!.title).toHaveLength(200));
});
describe('capture: the one path for paste today and the share extension later', () => {
  it('sends the parsed link to the capture endpoint', async () => {
    const send = jest.fn().mockResolvedValue({});
    await expect(capture(send, { text: 'Husn https://open.spotify.com/track/abc' })).resolves.toBe('SAVED');
    expect(send).toHaveBeenCalledWith('POST', '/v1/capture', { url: 'https://open.spotify.com/track/abc', title: 'Husn' });
  });
  it('does not call the server for something it cannot read', async () => {
    const send = jest.fn();
    await expect(capture(send, { text: 'nothing' })).resolves.toBe('NEEDS_TITLE');
    expect(send).not.toHaveBeenCalled();
  });
});
