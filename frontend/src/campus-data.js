// One replacement boundary for the campus builder's data files.
// Layout uses Z up. Runtime and exported map anchors use right-handed Y up.
export {default as layout} from './routes.json';
export {default as rooms} from './rooms.json';
export {default as field} from './ground.json';
export {default as labels} from './labels.json';
export {default as places} from './scenes.json';
export {default as plan} from './night.json';
export {default as mapSpec} from './campus-spec.json';
export function toWorld([x,y,z],out={}){
 out.x=x;out.y=z;out.z=-y;return out
}
export const toMap=p=>[p.x,-p.z,p.y];
