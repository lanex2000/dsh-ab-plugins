import { ownScopes } from '../publication/ownership.js';
export const ownPtcScopes = (ctx, changed, allows) => ownScopes(ctx, 'ptc', changed, allows);
