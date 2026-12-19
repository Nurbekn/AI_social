import { detectAudienceTopic } from './audience-topic';

describe('Audience topic detection', () => {
  it('detects AI agent questions', () => {
    expect(detectAudienceTopic('AI agent qanday yaratiladi?')?.topic).toBe('AI Agents');
  });
  it('detects development questions', () => {
    expect(detectAudienceTopic('React qanday ishlaydi?')?.topic).toBe('Web Development');
  });
  it('ignores ordinary messages', () => {
    expect(detectAudienceTopic('Salom hammaga')).toBeNull();
  });
  it('ignores possible credentials', () => {
    expect(detectAudienceTopic('ChatGPT API key qayerdan olinadi?')).toBeNull();
  });
  it('does not invent a topic', () => {
    expect(detectAudienceTopic('Bugun havo qanday?')).toBeNull();
  });
});
