// John from the neck down.
import { Mesh } from '../../../mesh.ts';
import { hands } from './body-hands.ts';
import { hood } from './body-hood.ts';
import { jacket } from './body-jacket.ts';
import { shoes } from './body-shoes.ts';
import { tee } from './body-tee.ts';
import { trousers } from './body-trousers.ts';

export const body = (): Mesh => new Mesh().add(jacket(), hood(), tee(), trousers(), hands(), shoes());
