/* Con quién puede escribirse cada ATC (pedido del director, 29/12/2026): solo con la Jefa de ATC, no entre ellas. La Jefa la asigna
   Administración («Comisiones ATC» → «Jefa de Atención al Cliente») y queda en com_config/atc_jefa de cada país. */
(function (raiz) {
    "use strict";
    /* tiene(permiso): ATC que no dirige. */
    function soloATC(tiene) { return (tiene("atc") || tiene("atencion")) && !tiene("jefe_atc") && !tiene("administracion") && !tiene("direccion"); }
    /* Chats que ve una ATC: el privado con la Jefa y los que le abrió alguien que no es ATC (Dirección, Administración). Ni General, ni grupos. */
    function chatPermitido(c, uid, jefa, atcs) {
        if (!c || c.tipo !== "privado") return false;
        var otro = (c.miembros || []).filter(function (u) { return u !== uid; })[0];
        return !!otro && (otro === jefa || !atcs[otro]);
    }
    var API = { soloATC: soloATC, chatPermitido: chatPermitido };
    if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.EQ_REGLA = API;
})(typeof window !== "undefined" ? window : this);
