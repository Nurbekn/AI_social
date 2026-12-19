import { EventEmitter } from 'node:events';
import { PublicFetchService } from './public-fetch.service';

const mockResolve4 = jest.fn<Promise<string[]>, [string]>();
const mockRequest = jest.fn();
let mockStatus = 200;
let mockBody = Buffer.from('a fixture');
let mockDestroyed = false;
let mockContentType = 'text/plain';

jest.mock('node:dns/promises', () => ({
  Resolver: class {
    resolve4(host: string) {
      return mockResolve4(host);
    }
  },
}));
jest.mock('node:https', () => ({
  request: (options: unknown, receive: (response: EventEmitter) => void) => {
    mockRequest(options);
    const req = new EventEmitter();
    return Object.assign(req, {
      end() {
        const response = Object.assign(new EventEmitter(), {
          statusCode: mockStatus,
          headers: {
            'content-type': mockContentType,
            location: 'https://local.internal/',
          },
          destroy(error?: Error) {
            mockDestroyed = true;
            if (error) response.emit('error', error);
          },
        });
        receive(response);
        if (mockDestroyed) return;
        response.emit('data', mockBody);
        if (!mockDestroyed) response.emit('end');
      },
    });
  },
}));

describe('Pinned public retrieval', () => {
  beforeEach(() => {
    mockRequest.mockClear();
    mockResolve4.mockReset();
    mockStatus = 200;
    mockBody = Buffer.from('a fixture');
    mockContentType = 'text/plain';
    mockDestroyed = false;
  });

  it('pins a public address and verifies TLS for the approved hostname', async () => {
    mockResolve4.mockResolvedValue(['8.8.8.8']);
    const result = await new PublicFetchService().read(
      'https://reader.fixture.dev/notes?lang=en',
    );
    expect(result.body).toBe('a fixture');
    expect(mockRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        hostname: '8.8.8.8',
        servername: 'reader.fixture.dev',
        path: '/notes?lang=en',
        rejectUnauthorized: true,
        headers: expect.objectContaining({
          Host: 'reader.fixture.dev',
        }) as unknown,
      }),
    );
  });

  it('reads bounded raster bytes and rejects a text response for a source image', async () => {
    mockResolve4.mockResolvedValue(['8.8.8.8']);
    const service = new PublicFetchService();
    await expect(
      service.readImage('https://reader.fixture.dev/image'),
    ).rejects.toThrow();
    mockDestroyed = false;
    mockContentType = 'image/png';
    mockBody = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff]);
    await expect(
      service.readImage('https://reader.fixture.dev/image'),
    ).resolves.toEqual(mockBody);
  });

  it('rejects private, mixed DNS answers before opening a connection', async () => {
    mockResolve4.mockResolvedValue(['8.8.8.8', '169.254.169.254']);
    await expect(
      new PublicFetchService().read('https://reader.fixture.dev/'),
    ).rejects.toThrow('public IPv4');
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('never follows redirects and cancels an oversized body', async () => {
    mockResolve4.mockResolvedValue(['8.8.8.8']);
    mockStatus = 302;
    await expect(
      new PublicFetchService().read('https://reader.fixture.dev/'),
    ).rejects.toThrow('redirect');
    expect(mockRequest).toHaveBeenCalledTimes(1);
    mockStatus = 200;
    mockDestroyed = false;
    mockBody = Buffer.alloc(1024 * 1024 + 1);
    await expect(
      new PublicFetchService().read('https://reader.fixture.dev/'),
    ).rejects.toThrow('size limit');
    expect(mockDestroyed).toBe(true);
  });
});
