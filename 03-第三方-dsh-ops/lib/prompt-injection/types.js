/** Provider failures reject admission and reach the host's normal agent/error channel. */
export class PromptProviderError extends Error {
    contributionId;
    revision;
    constructor(contributionId, revision, cause) {
        super(`Step-tail provider ${JSON.stringify(contributionId)} revision ${JSON.stringify(revision)} failed.`, { cause });
        this.contributionId = contributionId;
        this.revision = revision;
        this.name = 'PromptProviderError';
    }
}
