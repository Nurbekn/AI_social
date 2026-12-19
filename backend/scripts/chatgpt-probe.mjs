import { chatgpt } from './chatgpt-client.mjs';

try {
  const session =
    process.argv[2] === 'login'
      ? await chatgpt.signIn()
      : await chatgpt.getSession();

  console.log('Connection:', session.status);
  console.log('Plan usage enabled:', session.sharing);

  if (session.status === 'connected' && session.sharing) {
    const models = await chatgpt.listModels();

    console.log(
      'Available models:',
      models.map((model) => model.slug),
    );

    if (process.argv[2] === 'test') {
      const model = models.find(
        (item) => item.slug === 'gpt-6.2-sol',
      );

      if (!model) {
        throw new Error('Selected model unavailable');
      }

      const startedAt = Date.now();

      const result = await chatgpt.streamResponse({
        model: model.slug,

        instructions: `
          You are Atlas, the AI director of AI OS.
          Speak in natural Uzbek.
          Keep your response short.
          Do not claim to have performed any actions.
        `,

        input: 'Salom Atlas, o‘zingni tanishtir.',
      });

      if (!result.text.trim()) {
        throw new Error('Empty model response');
      }

      console.log('Model:', model.slug);
      console.log('Duration:', Date.now() - startedAt, 'ms');
      console.log('Atlas:', result.text);
    }
  }
} catch (error) {
  console.error(
    'ChatGPT integration failed:',
    error.code ?? error.name,
  );

  process.exitCode = 1;
}
