var SpendMatcher = {
  accountKey: function (banco, mascara) {
    return SpendUtil.lower(banco || '') + ':' + String(mascara || '');
  },

  ownSet: function (accounts) {
    var set = {};
    var i;
    var list = accounts || SpendConfig.DEFAULT_ACCOUNTS;
    for (i = 0; i < list.length; i++) {
      var row = list[i];
      if (Object.prototype.toString.call(row) === '[object Array]') {
        set[this.accountKey(row[0], row[1])] = true;
      } else {
        set[this.accountKey(row.banco, row.cuenta_mascara)] = true;
      }
    }
    return set;
  },

  isOwn: function (own, banco, mascara) {
    if (!mascara) return false;
    if (own[this.accountKey(banco, mascara)]) return true;
    var key;
    for (key in own) {
      if (own.hasOwnProperty(key) && key.split(':')[1] === String(mascara)) return true;
    }
    return false;
  },

  groupByRef: function (txns) {
    var groups = {};
    var i;
    for (i = 0; i < txns.length; i++) {
      var ref = String(txns[i].referencia || '');
      if (ref.length < 8) continue;
      if (!groups[ref]) groups[ref] = [];
      groups[ref].push(txns[i]);
    }
    return groups;
  },

  markInternalPair: function (origin, dest) {
    dest.tipo = 'transferencia_interna';
    dest.direccion = 'interno';
    dest.es_interno = true;
    dest.impacto_patrimonio = 0;
    dest.usar_en_saldo = 'SI';
    dest.banco_origen = origin.banco;
    dest.banco_destino = dest.banco || origin.banco_destino;
    dest.cuenta_origen = origin.cuenta_mascara || origin.cuenta_origen;
    dest.cuenta_destino = dest.cuenta_mascara || dest.cuenta_destino || origin.cuenta_destino;
    if (!dest.descripcion || dest.descripcion === origin.descripcion) {
      dest.descripcion =
        'Interno ' + dest.banco_origen + ' → ' + dest.banco_destino +
        (origin.descripcion ? ' (' + origin.descripcion + ')' : '');
    } else {
      dest.descripcion =
        'Interno ' + dest.banco_origen + ' → ' + dest.banco_destino + ': ' + dest.descripcion;
    }
    dest.contraparte = dest.banco_destino;
    dest.pata = 'recepcion';

    origin.es_interno = true;
    origin.impacto_patrimonio = 0;
    origin.usar_en_saldo = 'NO';
    origin.tipo = 'transferencia_interna';
    origin.direccion = 'interno';
    origin.banco_origen = dest.banco_origen;
    origin.banco_destino = dest.banco_destino;
    origin.cuenta_origen = dest.cuenta_origen;
    origin.cuenta_destino = dest.cuenta_destino;
    origin.pata = 'envio';
    origin.descripcion = dest.descripcion;
  },

  applyRefGroups: function (txns, own) {
    var groups = this.groupByRef(txns);
    var ref;
    for (ref in groups) {
      if (!groups.hasOwnProperty(ref)) continue;
      var group = groups[ref];
      var sales = [];
      var ins = [];
      var i;
      for (i = 0; i < group.length; i++) {
        if (group[i].direccion === 'sale') sales.push(group[i]);
        else if (group[i].direccion === 'entra') ins.push(group[i]);
      }

      if (sales.length && ins.length) {
        var origin = sales[0];
        var dest = ins[0];
        var sameBank = origin.banco === dest.banco;
        if (!sameBank || this.isOwn(own, dest.banco, dest.cuenta_mascara)) {
          this.markInternalPair(origin, dest);
          for (i = 0; i < group.length; i++) {
            if (group[i] !== dest && group[i] !== origin) {
              group[i].usar_en_saldo = 'NO';
              group[i].es_interno = true;
              group[i].impacto_patrimonio = 0;
              group[i].banco_origen = dest.banco_origen;
              group[i].banco_destino = dest.banco_destino;
            }
          }
          continue;
        }
      }

      if (group.length > 1) {
        group.sort(function (a, b) {
          if (a.pata === 'duplicado_aviso') return 1;
          if (b.pata === 'duplicado_aviso') return -1;
          return 0;
        });
        group[0].usar_en_saldo = 'SI';
        for (i = 1; i < group.length; i++) {
          group[i].usar_en_saldo = 'NO';
          group[i].descripcion = (group[i].descripcion || '') + ' [duplicado ' + ref + ']';
        }
      }
    }
  },

  matchAmountDateDuplicates: function (txns) {
    var i;
    var j;
    for (i = 0; i < txns.length; i++) {
      for (j = i + 1; j < txns.length; j++) {
        var a = txns[i];
        var b = txns[j];
        if (a.banco !== b.banco) continue;
        if (a.usar_en_saldo === 'NO' || b.usar_en_saldo === 'NO') continue;
        if (a.monto !== b.monto) continue;
        if (
          a.fecha &&
          b.fecha &&
          SpendUtil.fechaDay(a.fecha) !== SpendUtil.fechaDay(b.fecha)
        )
          continue;
        if (a.direccion !== b.direccion) continue;
        if (a.gmail_id && a.gmail_id === b.gmail_id) continue;
        var sameStory =
          (a.tipo === 'sinpe_recepcion' && b.tipo === 'deposito') ||
          (b.tipo === 'sinpe_recepcion' && a.tipo === 'deposito');
        if (!sameStory) continue;
        var keeper = a.referencia && a.referencia.length >= b.referencia.length ? a : b;
        var drop = keeper === a ? b : a;
        drop.usar_en_saldo = 'NO';
        drop.descripcion = (drop.descripcion || '') + ' [duplicado aviso]';
        if (!keeper.cuenta_mascara) keeper.cuenta_mascara = drop.cuenta_mascara;
        if (!keeper.referencia) keeper.referencia = drop.referencia;
      }
    }
  },

  markOwnDestination: function (txns, own) {
    var i;
    for (i = 0; i < txns.length; i++) {
      var t = txns[i];
      if (t.es_interno) continue;
      if (t.direccion !== 'sale') continue;
      if (!t.cuenta_destino) continue;
      if (!this.isOwn(own, '', t.cuenta_destino)) continue;
      if (t.cuenta_mascara && t.cuenta_mascara === t.cuenta_destino) continue;
      t.es_interno = true;
      t.tipo = 'transferencia_interna';
      t.direccion = 'interno';
      t.impacto_patrimonio = 0;
      t.usar_en_saldo = 'SI';
      t.banco_origen = t.banco;
      t.cuenta_origen = t.cuenta_mascara;
      t.cuenta_destino = t.cuenta_destino;
      t.descripcion = 'Interno ' + t.banco + ' → cuenta ' + t.cuenta_destino + (t.descripcion ? ' (' + t.descripcion + ')' : '');
    }
  },

  match: function (txns, accounts) {
    var own = this.ownSet(accounts);
    this.applyRefGroups(txns, own);
    this.matchAmountDateDuplicates(txns);
    this.markOwnDestination(txns, own);
    return txns;
  }
};
