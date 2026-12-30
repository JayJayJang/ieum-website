// The red light, for eyes that are used to the dark. Everything shows only the red part of its own color: the sky through
// the color mask in render.js, names and time strip through ink(), text and buttons through the colors under .red in sky.css.
// A red layer blended over the page would be shorter, but Safari's engine turns that into a plain red screen.

let on = false;
export const setInk = red => { on = red; };
/** A color as it is, or its red part while the red light is on: "#F2A900", "rgb(242,169,0)", "rgba(242,169,0,.8)". */
export const ink = css => !on ? css : css[0] === '#' ? css.slice(0, 3) + '0000' : css.replace(/(\d+),\s*\d+,\s*\d+/, '$1,0,0');
