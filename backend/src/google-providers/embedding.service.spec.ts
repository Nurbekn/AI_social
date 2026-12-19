jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));

import { cosineSimilarity } from './embedding.service';

describe('Embedding similarity', () => {
  const vector = {
    model: 'gemini-embedding-2',
    values: Array(768).fill(1) as number[],
  };

  it('matches identical vectors', () => {
    expect(cosineSimilarity(vector, vector)).toBeCloseTo(1);
  });

  it('rejects different model spaces', () => {
    expect(cosineSimilarity(vector, {
      ...vector,
      model: 'gemini-embedding-001',
    })).toBeNull();
  });

  it('rejects invalid dimensions', () => {
    expect(cosineSimilarity(vector, {
      ...vector,
      values: [1, 2],
    })).toBeNull();
  });

  it('rejects zero vectors', () => {
    expect(cosineSimilarity(vector, {
      ...vector,
      values: Array(768).fill(0),
    })).toBeNull();
  });
});
