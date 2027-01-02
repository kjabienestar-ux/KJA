import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration=fs.readFileSync(new URL('../supabase/dashboard_142_tareas_personales.sql',import.meta.url),'utf8');
const firstUser='10000000-0000-0000-0000-000000000001';
const secondUser='20000000-0000-0000-0000-000000000002';

test('personal tasks enforce ownership, allowed states, valid titles and private CRUD in RLS',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon;create role authenticated;create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${firstUser}'),('${secondUser}');
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;`);
    await db.exec(migration);

    await db.query(`select set_config('test.uid',$1,false)`,[firstUser]);
    await db.exec('set role authenticated');
    const inserted=await db.query(
      `insert into public.dash_tareas_personales(titulo,descripcion)
       values ($1,$2) returning id,usuario_id,estado`,
      ['Preparar materiales','Lista privada']
    );
    const taskId=inserted.rows[0].id;
    assert.equal(inserted.rows[0].usuario_id,firstUser);
    assert.equal(inserted.rows[0].estado,'por_hacer');

    await db.query(`select set_config('test.uid',$1,false)`,[secondUser]);
    const hidden=await db.query('select id from public.dash_tareas_personales');
    assert.deepEqual(hidden.rows,[]);
    const changedByOther=await db.query(
      `update public.dash_tareas_personales set estado='entregado' where id=$1 returning id`,
      [taskId]
    );
    assert.deepEqual(changedByOther.rows,[]);
    await assert.rejects(
      db.query(`insert into public.dash_tareas_personales(usuario_id,titulo)
        values ($1,'No propia')`,[firstUser]),
      /row-level security/i
    );

    await db.query(`select set_config('test.uid',$1,false)`,[firstUser]);
    const updated=await db.query(
      `update public.dash_tareas_personales set estado='en_curso'
       where id=$1 returning estado`,
      [taskId]
    );
    assert.equal(updated.rows[0].estado,'en_curso');
    await assert.rejects(
      db.query(`insert into public.dash_tareas_personales(titulo,estado)
        values ('Estado invalido','cancelada')`),
      /check constraint/i
    );
    await assert.rejects(
      db.query(`insert into public.dash_tareas_personales(titulo) values ('   ')`),
      /check constraint/i
    );
    await assert.rejects(
      db.query(`insert into public.dash_tareas_personales(titulo) values ($1)`,['x'.repeat(121)]),
      /check constraint/i
    );
  }finally{
    await db.close();
  }
});

test('anonymous users cannot read the personal task table',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon;create role authenticated;create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('test.uid',true),'')::uuid$$;`);
    await db.exec(migration);
    await db.exec('set role anon');
    await assert.rejects(
      db.query('select * from public.dash_tareas_personales'),
      /permission denied/i
    );
  }finally{
    await db.close();
  }
});
