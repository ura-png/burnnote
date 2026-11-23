export class SandboxAdapter {
  constructor() {
    this.platform = 'sandbox';
  }

  async publish({ target, text, title }) {
    const fakeId = `sbx_${Date.now().toString(36)}`;
    return {
      ok: true,
      externalId: fakeId,
      externalUrl: `sandbox://${target}/${fakeId}`,
      preview: (title ? `[${title}] ` : '') + text.slice(0, 140),
    };
  }
}
