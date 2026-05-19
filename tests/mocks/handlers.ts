import { http, HttpResponse } from 'msw'

export const handlers = [
  // OpenAI chat completions
  http.post('https://api.openai.com/v1/chat/completions', () => {
    return HttpResponse.json({
      id: 'chatcmpl-test',
      choices: [
        {
          message: {
            role: 'assistant',
            content: 'Prato delicioso com sabor incrível.',
          },
          finish_reason: 'stop',
          index: 0,
        },
      ],
      usage: { total_tokens: 50, prompt_tokens: 30, completion_tokens: 20 },
    })
  }),

  // OpenAI image generation
  http.post('https://api.openai.com/v1/images/generations', () => {
    // 1x1 transparent PNG as base64
    const tiny1x1Png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    return HttpResponse.json({
      data: [{ b64_json: tiny1x1Png }],
    })
  }),

  // Resend email send
  http.post('https://api.resend.com/emails', () => {
    return HttpResponse.json({ id: 'email-test-id' })
  }),
]
