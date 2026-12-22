import { describe, expect, it, vi } from 'vitest';
import { uploadAcceptedFiles } from '@/lib/uploadFiles';

const { upload, from } = vi.hoisted(() => {
  const upload = vi.fn(async () => ({ data: { path: 'docs/notes.txt' }, error: null }));
  const from = vi.fn(() => ({ upload }));
  return { upload, from };
});

vi.mock('@shellui/sdk', () => ({
  shellui: {
    storage: {
      from,
    },
  },
}));

function namedFile(name: string): File {
  const file = new File(['x'], 'placeholder.txt');
  Object.defineProperty(file, 'name', { value: name });
  return file;
}

describe('uploadAcceptedFiles', () => {
  it('does not upload a File named .. or nested/evil.txt, and uploads notes.txt once', async () => {
    upload.mockClear();
    from.mockClear();

    const result = await uploadAcceptedFiles('company', 'docs', [
      namedFile('..'),
      namedFile('nested/evil.txt'),
      namedFile('notes.txt'),
    ]);

    expect(result).toEqual({ rejected: true, uploaded: 1 });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(
      'docs/notes.txt',
      expect.objectContaining({ name: 'notes.txt' }),
      {
        upsert: true,
      },
    );
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('company');
  });

  it('does not call shellui.storage.from().upload when every name is rejected', async () => {
    upload.mockClear();
    from.mockClear();

    const result = await uploadAcceptedFiles('company', '', [
      namedFile('..'),
      namedFile('nested/evil.txt'),
    ]);

    expect(result).toEqual({ rejected: true, uploaded: 0 });
    expect(from).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });
});
