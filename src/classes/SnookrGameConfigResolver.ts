import { publicUrl } from '../publicUrl';
import { ResourceNameResolver } from './ResourceNameResolver';

export class SnookrGameConfigResolver extends ResourceNameResolver {
    resolveResourceName(gameName: string): string {
        return publicUrl(`games/${gameName.replace(/[^a-z]/g, '')}.json`);
    }
}
