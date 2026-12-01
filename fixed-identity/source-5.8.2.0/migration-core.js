globalThis.RocaMigration=(function migrationCore(FIXED,LEGACY){
 const BANK='rocaVisualLocalBankV2',OLD='rocaVisualLocalReferenceV1',FORM='rocaFormV45',CAL='rocaAutoCalibrationV58';
 const formURL=s=>typeof s==='string'&&/^https:\/\/docs\.google\.com\/forms\/d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(s)?s.replace(/\/$/,''):null;
 function pack(data,R,C){const refs=C.bank(Array.isArray(data[BANK])?data[BANK]:data[OLD]?[data[OLD]]:[],R,6),out={references:refs};const f=formURL(data[FORM]);if(f)out.form=f;if(typeof data[CAL]==='boolean')out.calibration=data[CAL];return out}
 function merge(data,incoming,R,C){const a=pack(data,R,C),b=C.bank(incoming.references,R,6),refs=C.unique([...a.references,...b]);if(refs.length>6)throw Error('La nueva instalación ya tiene referencias diferentes; no se borrará ninguna.');const out={[BANK]:refs};if(!a.form&&formURL(incoming.form))out[FORM]=formURL(incoming.form);if(typeof a.calibration!=='boolean'&&typeof incoming.calibration==='boolean')out[CAL]=incoming.calibration;return out}
 return {BANK,OLD,FORM,CAL,FIXED,LEGACY,pack,merge}
})("mebhddhipdiaojljkgggecagpbnajdgg",["pkoaigenhlelpjjcobdfkhbpcjgmpdgc","fgcindojiacbnoinkhoheblakifomkol"]);