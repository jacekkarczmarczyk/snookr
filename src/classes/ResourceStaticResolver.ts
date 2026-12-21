import { publicUrl } from '../publicUrl';
import { ResourceNameResolver } from './ResourceNameResolver';

export class ResourceStaticResolver extends ResourceNameResolver {
    /**
     * @param _resolves paths of the files in public/ by resource name
     */
    constructor(private readonly _resolves: Record<string, string>) {
        super();
    }

    resolveResourceName(resourceName: string): string | undefined {
        const path = this._resolves[resourceName];
        return path === undefined ? undefined : publicUrl(path);
    }
}
