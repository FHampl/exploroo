export const RED = '#b4301f';
export const BLUE = '#1c3aa9';

export const CSS_TEXT = `
#outline{position:absolute;left:0;top:0;box-sizing:border-box;border:1.5px solid ${BLUE};border-radius:8px;
box-shadow:0 0 0 1px #fbfaf7b3;will-change:transform}
#label{position:absolute;left:0;top:0;padding:3px 7px;border-radius:4px;background:${BLUE};color:#fff;white-space:nowrap;
font:11px/15px ui-monospace,'SF Mono',Menlo,Consolas,monospace;will-change:transform}
[hidden]{display:none!important}
.mark{position:absolute;left:0;top:0}
.mark svg{position:absolute;left:0;top:0;overflow:visible}
.mark path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.halo{stroke:#fbfaf7;stroke-opacity:.8;stroke-width:5}
.pen{stroke:${RED};stroke-width:2}
.halo,.pen{stroke-dasharray:1;animation:draw .25s ease-out both}
.live path{stroke-dasharray:none;animation:none}
.tag{position:absolute;left:0;top:0;width:22px;height:22px;border-radius:50%;background:${RED};color:#fff;text-align:center;
font:700 12px/22px Charter,'Bitstream Charter','Sitka Text',Cambria,Georgia,serif;box-shadow:0 0 0 1.5px #fbfaf7}
.improvement .pen{stroke:${BLUE}}
.improvement .tag{background:${BLUE}}
.behind{opacity:.3}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){.halo,.pen{animation:none}}`;
