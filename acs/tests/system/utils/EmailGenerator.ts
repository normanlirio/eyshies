export class EmailGenerator {
  private static readonly ADJECTIVES = [
    'swift',
    'bright',
    'calm',
    'dark',
    'eager',
    'fancy',
    'gentle',
    'happy',
    'icy',
    'jolly',
    'keen',
    'lively',
    'merry',
    'noble',
    'odd',
    'proud',
    'quiet',
    'rapid',
    'silly',
    'tidy',
    'urban',
    'vivid',
    'witty',
    'zany',
    'bold',
    'clever',
    'daring',
    'epic',
    'fierce',
    'grand',
  ];

  private static readonly NOUNS = [
    'fox',
    'bear',
    'hawk',
    'wolf',
    'lynx',
    'deer',
    'frog',
    'crow',
    'duck',
    'crab',
    'moth',
    'dove',
    'mole',
    'pike',
    'wren',
    'newt',
    'puma',
    'ibis',
    'koala',
    'otter',
    'panda',
    'raven',
    'squid',
    'tiger',
    'viper',
    'whale',
    'zebra',
    'falcon',
    'badger',
    'condor',
  ];

  private static readonly FAKE_DOMAINS = [
    'mailnull.test',
    'noreply.example',
    'fakebox.invalid',
    'devnull.test',
    'ghostmail.example',
    'voidinbox.invalid',
    'sandpit.test',
    'nowhere.example',
    'blackhole.invalid',
    'tempzone.test',
    'phantombox.example',
    'nullpost.invalid',
    'dummyhost.test',
    'shadowmail.example',
    'emptybox.invalid',
  ];

  private static readonly RESERVED_DOMAINS = [
    'example.com',
    'example.net',
    'example.org',
    'test.com',
    'invalid.com',
    'localhost.test',
  ];

  private readonly domains: string[];
  private readonly _history: string[] = [];

  constructor(extraDomains: string[] = []) {
    this.domains = [
      ...EmailGenerator.FAKE_DOMAINS,
      ...EmailGenerator.RESERVED_DOMAINS,
      ...extraDomains,
    ];
  }

  private pick<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  private randDigits(n = 4): string {
    return Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join(
      '',
    );
  }

  private buildUsername(): string {
    const strategies = [
      () => {
        const sep = this.pick(['', '_', '.']);
        const suffix = this.pick(['', this.randDigits(2), this.randDigits(3)]);
        return `${this.pick(EmailGenerator.ADJECTIVES)}${sep}${this.pick(EmailGenerator.NOUNS)}${suffix}`;
      },
      () => {
        const init = String.fromCharCode(97 + Math.floor(Math.random() * 26));
        const sep = this.pick(['.', '_', '']);
        const year = 1970 + Math.floor(Math.random() * 36);
        return `${init}${sep}${this.pick(EmailGenerator.NOUNS)}${year}`;
      },
      () => {
        const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        const len = 6 + Math.floor(Math.random() * 7);
        return Array.from(
          { length: len },
          () => chars[Math.floor(Math.random() * chars.length)],
        ).join('');
      },
      () => {
        const sep = this.pick(['_', '.', '']);
        return `${this.pick(EmailGenerator.NOUNS)}${sep}${this.randDigits(2 + Math.floor(Math.random() * 4))}`;
      },
    ];
    return this.pick(strategies)();
  }

  one(domain?: string): string {
    const email = `${this.buildUsername()}@${domain ?? this.pick(this.domains)}`;
    this._history.push(email);
    return email;
  }

  many(count = 10, domain?: string): string[] {
    if (count < 1) throw new Error('count must be at least 1');
    const emails = new Set<string>();
    for (let i = 0; i < count * 25 && emails.size < count; i++) {
      emails.add(this.one(domain));
    }
    if (emails.size < count) {
      throw new Error(
        `Could only generate ${emails.size}/${count} unique emails. Add more domains via extraDomains.`,
      );
    }
    return [...emails].sort();
  }

  addDomains(...domains: string[]): void {
    this.domains.push(...domains);
  }

  get domainPool(): string[] {
    return [...this.domains];
  }

  get history(): string[] {
    return [...this._history];
  }

  resetHistory(): void {
    this._history.length = 0;
  }
}
