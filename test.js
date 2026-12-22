const assert = require("node:assert/strict");
const {normalizePhoneE164,partnerMatchesPhone,pickCanonicalPhoneMatch,isSyntheticZadarmaPartner}=require("./index.js");
// Fictional, non-dialable Spanish test number; NANP 555-01xx reserved examples.
for(const phone of ["111 111 111","+34 111 111 111","0034111111111","111111111"])assert.equal(normalizePhoneE164(phone),"+34111111111");
assert.equal(normalizePhoneE164("+1 (202) 555-0142"),"+12025550142");
assert.equal(normalizePhoneE164(""),null);
assert.equal(partnerMatchesPhone({phone:"111111111",mobile:false},"+34111111111"),true);
assert.equal(partnerMatchesPhone({phone:"0034111111111"},"+34111111111"),true);
assert.equal(partnerMatchesPhone({phone:"+12025550142",mobile:false},"+34111111111"),false);
const synthetic={id:10,name:"Llamada saliente (111111111)",phone:"111111111",mobile:false,email:false};
const real={id:11,name:"Contacto ficticio de prueba",phone:"111111111",mobile:false,email:"fixture@example.invalid"};
const picked=pickCanonicalPhoneMatch([synthetic,real]);
assert.equal(picked.partner.id,11);
assert.deepEqual(picked.syntheticPartners.map(p=>p.id),[10]);
assert.equal(isSyntheticZadarmaPartner(synthetic),true);
assert.equal(isSyntheticZadarmaPartner(real),false);
console.log("Phone normalization and partner matching OK");
