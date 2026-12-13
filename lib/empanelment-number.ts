export function empanelmentNumber(reference:string):string|null {
 const m=/^SAM-([0-9]{4})-[A-Z0-9]{1,24}-([0-9]{3,12})$/.exec(reference.toUpperCase());
 return m?m[1]+"-"+m[2]:null;
}
