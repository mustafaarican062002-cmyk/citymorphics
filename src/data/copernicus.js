export const IMPERVIOUSNESS_WMS_URL = '/copernicus-imperviousness';

export async function findImperviousness2024Layer() {
  const url = `${IMPERVIOUSNESS_WMS_URL}?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0`;
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`The Copernicus map service did not respond (${response.status}).`);
  const xml = await response.text();
  const document = new DOMParser().parseFromString(xml, 'text/xml');
  if (document.querySelector('parsererror')) throw new Error('Could not read the Copernicus service catalog.');
  const layers = [...document.querySelectorAll('Layer')]
    .map((layer) => ({
      name: layer.querySelector(':scope > Name')?.textContent?.trim(),
      title: layer.querySelector(':scope > Title')?.textContent?.trim() || '',
    }))
    .filter((layer) => layer.name);
  const match =
    layers.find((layer) => /imperviousness density.*2024/i.test(layer.title)) ||
    layers.find((layer) => /HRL_NVLCC_IMD_2024_10m/i.test(layer.name));
  if (match)
    return { url: IMPERVIOUSNESS_WMS_URL, layerName: match.name, title: match.title || 'Imperviousness Density 2024' };
  // The official EEA service record publishes this layer identifier alongside the WMS endpoint.
  return { url: IMPERVIOUSNESS_WMS_URL, layerName: 'HRL_NVLCC_IMD_2024_10m', title: 'Imperviousness Density 2024' };
}

export async function findImperviousBuiltUp2024Layer() {
  const url = `${IMPERVIOUSNESS_WMS_URL}?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0`;
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`The Copernicus map service did not respond (${response.status}).`);
  const xml = await response.text();
  const document = new DOMParser().parseFromString(xml, 'text/xml');
  if (document.querySelector('parsererror')) throw new Error('Could not read the Copernicus service catalog.');
  const layers = [...document.querySelectorAll('Layer')]
    .map((layer) => ({
      name: layer.querySelector(':scope > Name')?.textContent?.trim(),
      title: layer.querySelector(':scope > Title')?.textContent?.trim() || '',
    }))
    .filter((layer) => layer.name);
  const match =
    layers.find((layer) => /impervious built.?up.*2024/i.test(layer.title)) ||
    layers.find((layer) => /HRL_NVLCC_IBU_2024_10m/i.test(layer.name));
  if (!match) throw new Error('This WMS service does not list the Impervious Built-Up 2024 layer.');
  return { url: IMPERVIOUSNESS_WMS_URL, layerName: match.name, title: match.title || 'Impervious Built-Up 2024' };
}
