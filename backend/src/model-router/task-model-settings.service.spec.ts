jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));

import { prioritizeModel } from './task-model-settings.service';

describe('Task model priority', () => {
  const models = ['model-a', 'model-b'];

  it('preserves the default order', () => {
    expect(prioritizeModel(models, null)).toEqual(models);
  });

  it('prioritizes an eligible model', () => {
    expect(prioritizeModel(models, 'model-b'))
      .toEqual(['model-b', 'model-a']);
  });

  it('never adds an unapproved model', () => {
    expect(prioritizeModel(models, 'unknown')).toEqual(models);
  });

  it('does not modify the original list', () => {
    prioritizeModel(models, 'model-b');
    expect(models).toEqual(['model-a', 'model-b']);
  });
});
