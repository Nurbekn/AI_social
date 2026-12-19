import { CloudflareImageProvider } from './cloudflare-image.provider';

const freePlan = {
  state: 'Provisioned',
  price: 0,
  rate_plan: { id: 'workers_free', public_name: 'Workers Free' },
};

describe('CloudflareImageProvider', () => {
  const provider = new CloudflareImageProvider();
  const imageInput = {
    prompt: 'O‘zbekiston uchun grafik '.repeat(100),
    width: 1080,
    height: 1350,
    requestId: 'fixture-request',
    signal: new AbortController().signal,
  };

  function configure() {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32);
    process.env.CLOUDFLARE_API_TOKEN = 'test-token';
  }

  beforeEach(() => {
    const env = { ...process.env };
    delete env.CLOUDFLARE_ACCOUNT_ID;
    delete env.CLOUDFLARE_API_TOKEN;
    delete env.CLOUDFLARE_IMAGE_STEPS;
    jest.replaceProperty(process, 'env', env);
  });

  afterEach(() => jest.restoreAllMocks());

  it('does not send requests with missing credentials', async () => {
    const request = jest.spyOn(global, 'fetch');
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: false });
    await expect(provider.generate(imageInput)).rejects.toThrow('could not be verified');
    expect(request).not.toHaveBeenCalled();
  });

  it('does not treat credentials or an unverifiable plan as proof of free funding', async () => {
    configure();
    const request = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(null, { status: 403 }));
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: false, paidOveragePossible: true });
    await expect(provider.generate(imageInput)).rejects.toThrow('could not be verified');
    expect(request.mock.calls.every(([url]) => String(url).endsWith('/subscriptions'))).toBe(true);
  });

  it('recognizes an explicit Workers Free subscription', async () => {
    configure();
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ success: true, result: [freePlan] }));
    await expect(provider.entitlement()).resolves.toEqual({
      verified: true, funding: 'free', paidOveragePossible: false, maxRequestsPerHour: 20,
    });
  });

  it.each([[undefined, 4], ['6', 6]] as const)('decodes the model image using the configured steps %s', async (configuredSteps, steps) => {
    configure();
    if (configuredSteps) process.env.CLOUDFLARE_IMAGE_STEPS = configuredSteps;
    const bytes = Buffer.from('fixture-image');
    const request = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true, result: [freePlan] }))
      .mockResolvedValueOnce(Response.json({ success: true, result: { image: bytes.toString('base64') } }));
    await expect(provider.generate(imageInput)).resolves.toEqual(bytes);
    expect(request).toHaveBeenNthCalledWith(
      2, `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/run/${provider.model}`,
      expect.objectContaining({ method: 'POST', redirect: 'error', signal: imageInput.signal }),
    );
    const body = JSON.parse(String(request.mock.calls[1][1]?.body)) as { prompt: string; steps: number };
    expect(Array.from(body.prompt)).toHaveLength(900);
    expect(body.steps).toBe(steps);
  });

  it('rechecks the plan before inference and rejects a concurrent upgrade', async () => {
    configure();
    const request = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true, result: [freePlan] }))
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [freePlan, { ...freePlan, price: 5, rate_plan: { public_name: 'Workers Paid' } }],
      }));
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: true });
    await expect(provider.generate(imageInput)).rejects.toThrow('could not be verified');
    expect(request.mock.calls.every(([url]) => String(url).endsWith('/subscriptions'))).toBe(true);
  });

  it('recognizes Cloudflare Free Plan with state Paid or Active and zero price', async () => {
    configure();
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [{ state: 'Paid', price: 0, rate_plan: { id: 'free', public_name: 'Cloudflare Free Plan' } }],
      }))
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [{ state: 'Active', price: 0, rate_plan: { id: 'free', public_name: 'Cloudflare Free Plan' } }],
      }));
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: true, paidOveragePossible: false });
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: true, paidOveragePossible: false });
  });

  it('blocks Workers Paid and non-zero price plans', async () => {
    configure();
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [{ state: 'Paid', price: 5, rate_plan: { id: 'workers_paid', public_name: 'Workers Paid' } }],
      }))
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [{ state: 'Paid', price: 0, rate_plan: { public_name: 'Workers Paid' } }],
      }))
      .mockResolvedValueOnce(Response.json({
        success: true,
        result: [{ state: 'Paid', price: 20, rate_plan: { public_name: 'Cloudflare Free Plan' } }],
      }));
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: false, paidOveragePossible: true });
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: false, paidOveragePossible: true });
    await expect(provider.entitlement()).resolves.toMatchObject({ verified: false, paidOveragePossible: true });
  });

  it('reports a provider limit without retrying', async () => {
    configure();
    const request = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true, result: [freePlan] }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(provider.generate(imageInput)).rejects.toThrow('HTTP 429');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
