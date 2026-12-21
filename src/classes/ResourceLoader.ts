import type { ResourceNameResolver } from './ResourceNameResolver';

export class ResourceLoader {
    private readonly _cache: Record<string, HTMLImageElement | null> = {};

    constructor(private readonly _resourceNameResolver: ResourceNameResolver) {
    }

    loadResource(resourceName: string, isMandatory = true): Promise<HTMLImageElement | null> {
        return new Promise((resolve, reject) => this._loadResourcePromise(resourceName, isMandatory, resolve, reject));
    }

    getCachedResource(resourceName: string): HTMLImageElement | null {
        if (resourceName in this._cache) {
            return this._cache[resourceName];
        }

        throw new Error(`Resource "${resourceName}" is not loaded yet`);
    }

    loadResources(resourceNames: string[], isMandatory = true): Promise<(HTMLImageElement | null)[]> {
        return Promise.all(resourceNames.map(resourceName => this.loadResource(resourceName, isMandatory)));
    }

    private _loadResourcePromise(
        resourceName: string,
        isMandatory: boolean,
        resolve: (image: HTMLImageElement | null) => void,
        reject: (reason: string) => void,
    ): void {
        if (resourceName in this._cache) {
            resolve(this._cache[resourceName]);
            return;
        }

        const resourceNameResolved = this._resourceNameResolver.resolveResourceName(resourceName);
        if (typeof resourceNameResolved === 'undefined') {
            reject(`Resource name "${resourceName}" cannot be resolved`);
            return;
        }

        // Resolved only when the image is really loaded (it used to be resolved after 100 ms anyway, so a slower
        // image was cached before it was loaded and painted empty)
        const resourceImage = new Image();
        resourceImage.onload = () => {
            this._cache[resourceName] = resourceImage;
            resolve(resourceImage);
        };
        resourceImage.onerror = () => {
            if (isMandatory) {
                reject(`Failed to load resource "${resourceName}"`);
            } else {
                resolve(null);
            }
        };
        resourceImage.src = resourceNameResolved;
    }
}
