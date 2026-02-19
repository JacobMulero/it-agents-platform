export interface ChecksumValidatorDeps {
  computeSha256: (filePath: string) => Promise<string>;
}

export interface ChecksumResult {
  valid: boolean;
  expected?: string;
  actual?: string;
}

export class ChecksumValidator {
  constructor(private readonly deps: ChecksumValidatorDeps) {}

  async validate(filePath: string, expectedSha256: string): Promise<ChecksumResult> {
    const actual = await this.deps.computeSha256(filePath);
    if (actual === expectedSha256) {
      return { valid: true };
    }
    return { valid: false, expected: expectedSha256, actual };
  }
}
