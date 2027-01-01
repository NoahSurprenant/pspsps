/** The indices <values> of a shape of <vertices> corners, in two bytes each where that reaches them all (65535 is the card's own mark). */
export function indexArray(values: ArrayLike<number>, vertices: number): Uint16Array | Uint32Array {
  return vertices <= 65535 ? Uint16Array.from(values) : Uint32Array.from(values);
}
