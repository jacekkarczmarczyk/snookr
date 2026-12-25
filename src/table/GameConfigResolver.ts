import { publicUrl } from '../publicUrl';
import { ResourceNameResolver } from './ResourceNameResolver';

export class GameConfigResolver extends ResourceNameResolver {
    resolveResourceName(gameName: string): string {
        return publicUrl(`games/${gameName.replace(/[^a-z]/g, '')}.json`);
    }
}
