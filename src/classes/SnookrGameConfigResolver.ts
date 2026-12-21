import { ResourceNameResolver } from './ResourceNameResolver';

export class SnookrGameConfigResolver extends ResourceNameResolver {
    resolveResourceName(gameName: string): string {
        return `games/${gameName.replace(/[^a-z]/g, '')}.json`;
    }
}
