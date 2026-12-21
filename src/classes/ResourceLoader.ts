import type { ResourceNameResolver } from './ResourceNameResolver';

export class ResourceLoader {
    private readonly _cache: Record<string, HTMLImageElement | null> = {};
    private _loadingCount = 0;
    private _loadedCount = 0;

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

        const resourceImage = new Image();
        resourceImage.src = resourceNameResolved;
        this._loadingCount = this._loadedCount + 1;

        const timeout = window.setTimeout(() => this._resourceLoaded(resourceName, resourceImage, timeout, resolve), 100);

        resourceImage.onload = () => this._resourceLoaded(resourceName, resourceImage, timeout, resolve);
        resourceImage.onerror = () => this._resourceNotLoaded(isMandatory, timeout, resolve, reject, resourceName);
    }

    private _resourceLoaded(resourceName: string, resourceImage: HTMLImageElement, timeout: number, resolve: (image: HTMLImageElement) => void): void {
        window.clearTimeout(timeout);

        this._cache[resourceName] = resourceImage;

        this._loadedCount = this._loadedCount + 1;
        if (this._loadingCount === this._loadedCount) {
            this._loadingCount = 0;
            this._loadedCount = 0;
        }

        resolve(resourceImage);
    }

    private _resourceNotLoaded(
        isMandatory: boolean,
        timeout: number,
        resolve: (image: null) => void,
        reject: (reason: string) => void,
        resourceName: string,
    ): void {
        window.clearTimeout(timeout);

        if (isMandatory) {
            reject(`Failed to load resource "${resourceName}"`);
        } else {
            this._loadingCount = this._loadingCount - 1;
            if (this._loadingCount === this._loadedCount) {
                this._loadingCount = 0;
                this._loadedCount = 0;
            }

            resolve(null);
        }
    }
}
