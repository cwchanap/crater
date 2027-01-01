import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it } from 'vitest';
import { Photos } from '../src/photos';

let database: IDBFactory;
beforeEach(() => void (database = new IDBFactory()));
const open = (): Photos => new Photos(() => database);
const read = async (url: string | null): Promise<string | null> => url && (await fetch(url)).text();

it('has the photo of a sight, and none of the others', async () => {
  const photos = open();
  await photos.keep('tower', new Blob(['tower at night']));
  expect(await read(await photos.url('tower'))).toBe('tower at night');
  expect(await photos.url('park')).toBeNull();
});

it('has it again on the next visit, under one address', async () => {
  await open().keep('tower', new Blob(['tower at night']));
  const photos = open();
  const url = await photos.url('tower');
  expect(await read(url)).toBe('tower at night');
  expect(await photos.url('tower')).toBe(url);
});

it('forgets them all', async () => {
  const photos = open();
  await photos.keep('tower', new Blob(['tower at night']));
  await photos.clear();
  expect(await photos.url('tower')).toBeNull();
  expect(await open().url('tower')).toBeNull();
});

it('has them as long as the page without a database', async () => {
  const photos = new Photos(() => {
    throw new Error('sandboxed');
  });
  await photos.keep('tower', new Blob(['tower at night']));
  expect(await read(await photos.url('tower'))).toBe('tower at night');
  expect(await photos.url('park')).toBeNull();
  await photos.clear();
  expect(await photos.url('tower')).toBeNull();
});
