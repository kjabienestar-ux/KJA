import fs from 'node:fs';
import vm from 'node:vm';
export function contractHarness(){
  const c=vm.createContext({TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,Blob,console,Intl,Date,atob,btoa,setTimeout,clearTimeout,navigator:{userAgent:'Contract report test'},document:{createElement:()=>({})}});
  c.window=c;c.self=c;
  for(const name of ['vendor/jspdf-4.2.1.umd.min','vendor/jspdf-autotable-5.0.7.min','contract-report-model','contract-report-pdf'])vm.runInContext(fs.readFileSync(new URL(`../../assets/js/${name}.js`,import.meta.url),'utf8'),c);
  return c;
}
export function contractPerson(overrides={}){
  return {id:1,nombre:'Ana Ejemplo',area:'Ingeniería',activo:true,tipo_vinculo:'practicas',contrato_inicio:'2026-09-01',contrato_fin_referencia:'2026-12-20',resumen:{meta:500,cumplidas:420,semana_horas:25,fecha_fin_estimada:'2027-01-02',horas_no_laborables:10},...overrides};
}
export function contractFixture(){
  const personas=[
    contractPerson({id:1,nombre:'Ana Ejemplo (datos ficticios)',contrato_fin_referencia:'2026-12-05'}),
    contractPerson({id:2,nombre:'Luis Demostración',tipo_vinculo:'voluntariado',area:'Bienestar',contrato_fin_referencia:'2026-12-11',resumen:{meta:200,cumplidas:200,semana_horas:20}}),
    contractPerson({id:3,nombre:'María del Carmen Apellidos de Demostración',tipo_vinculo:'ambos',area:'Administración',contrato_fin_referencia:'2026-12-18',resumen:{meta:500,cumplidas:550,semana_horas:25,voluntariado:{meta:100,cumplidas:50,semana_horas:10,fecha_fin_estimada:'2027-01-15'}}}),
    contractPerson({id:4,nombre:'Sofía Datos Pendientes',contrato_inicio:null,contrato_fin_referencia:null,contrato_pendiente:true,resumen:{cumplidas:8,pendiente:true}}),
    contractPerson({id:5,nombre:'Pedro Sin Jornada',resumen:{meta:400,cumplidas:300,semana_horas:0,fecha_fin_estimada:null}}),
    contractPerson({id:6,nombre:'José Ingreso Futuro',contrato_inicio:'2027-01-01',contrato_fin_referencia:'2027-05-01',resumen:{meta:500,cumplidas:0,semana_horas:20,fecha_fin_estimada:'2027-06-25'}}),
    contractPerson({id:7,nombre:'Baja excluida',activo:false})
  ];
  for(let i=0;i<28;i++)personas.push(contractPerson({id:20+i,nombre:`Colaborador Ficticio ${String(i+1).padStart(2,'0')}`,area:['Ingeniería','Marketing','Bienestar'][i%3],contrato_fin_referencia:`2027-01-${String(i+1).padStart(2,'0')}`,resumen:{meta:500,cumplidas:100+i*13,semana_horas:25,fecha_fin_estimada:'2027-02-15'}}));
  return {ok:true,hoy:'2026-12-11',personas};
}
