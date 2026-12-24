/** An agent's or a capability's file name as a title: my-agent becomes My Agent. */
export const formatName = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
