import { ResourceNameResolver } from './ResourceNameResolver';

export class ResourceStaticResolver extends ResourceNameResolver {
    constructor(private readonly _resolves: Record<string, string>) {
        super();
    }

    resolveResourceName(resourceName: string): string | undefined {
        return this._resolves[resourceName];
    }
}
