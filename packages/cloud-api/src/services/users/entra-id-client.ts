export interface EntraIdUser {
  entraId: string;
  email: string;
  displayName: string;
}

export interface EntraIdClientDeps {
  graphApiGet: (path: string) => Promise<{ value: Array<{ id: string; mail: string; displayName: string }> }>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class EntraIdClient {
  constructor(private readonly deps: EntraIdClientDeps) {}

  async findByEmail(email: string): Promise<EntraIdUser | null> {
    const result = await this.deps.graphApiGet(`/users?$filter=mail eq '${email}'`);

    if (!result.value || result.value.length === 0) {
      return null;
    }

    const user = result.value[0];
    return {
      entraId: user.id,
      email: user.mail,
      displayName: user.displayName,
    };
  }
}
