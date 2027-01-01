import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {Module} from "node:module";
import type {RowDataPacket} from "mysql2/promise";

const loader=Module as unknown as {
  _load:(name:string,...args:unknown[])=>unknown
};
const original=loader._load;
loader._load=function(name:string,...args:unknown[]){
  return name==="server-only"?{}:original.call(this,name,...args);
};

async function main(){

  assert.equal(process.env.DB_HOST,"127.0.0.1");
  assert.equal(process.env.DB_PORT,"33078");
  assert.equal(process.env.DB_NAME,"sam_ci_invitation");
  assert.equal(process.env.DB_USER,"sam_ci");
  assert.equal(process.env.SAMANJASYA_PROTECTED_FIXTURE,"true");
  assert.equal(process.env.SAMANJASYA_SYNTHETIC_SMTP_ENABLED,"false");

  const {getPool}=await import("../lib/mysql-pool");

  const {
    allocateDisplayReference,
    allocateInvitationDisplayReference,
    normalizeReferenceName,
    referenceSequenceKey
  }=await import("../lib/application-display-reference");

  const {
    displayTablesAvailable,
    validApplicationReference,
    getDisplayReference,
    resolveApplicationReference
  }=await import("../lib/application-reference-lookup");

  const pool=getPool();

  try{

    assert.equal(await displayTablesAvailable(),true);

    const name="Synthetic Reference";
    const stem="SYNTHETIC-REFERENCE";

    assert.equal(normalizeReferenceName(name),stem);
    assert.equal(normalizeReferenceName(" synthetic   reference "),stem);

    assert.equal(
      referenceSequenceKey(name),
      referenceSequenceKey("SYNTHETIC REFERENCE")
    );

    assert.ok(!normalizeReferenceName("SAM Example").startsWith("SAM-"));

    console.log("PASS: Normalization and reserved namespace");

    const [apps]=await pool.query<RowDataPacket[]>(
      "SELECT id,reference FROM applications WHERE reference LIKE 'SAM-%' ORDER BY id LIMIT 8"
    );

    const [drafts]=await pool.query<RowDataPacket[]>(
      "SELECT id FROM invitation_drafts ORDER BY id LIMIT 4"
    );

    assert.ok(apps.length>=8);
    assert.ok(drafts.length>=4);

    async function allocate(
      kind:"application"|"invitation",
      id:string,
      fullName:string,
      rollback=false
    ){
      const c=await pool.getConnection();

      try{
        await c.beginTransaction();

        const table=kind==="application"
          ?"applications":"invitation_drafts";

        const [owners]=await c.execute<RowDataPacket[]>(
          "SELECT id FROM "+table+" WHERE id=? FOR UPDATE",
          [id]
        );

        assert.equal(owners.length,1);

        const result=kind==="application"
          ?await allocateDisplayReference(c,id,fullName)
          :await allocateInvitationDisplayReference(c,id,fullName);

        if(rollback)await c.rollback();
        else await c.commit();

        return result;

      }catch(e){
        await c.rollback();
        throw e;
      }finally{
        c.release();
      }
    }

    assert.equal(
      await allocate("invitation",drafts[0].id,name),
      stem+"-001"
    );

    assert.equal(
      await allocate("invitation",drafts[1].id,name),
      stem+"-002"
    );

    assert.equal(
      await allocate("application",apps[0].id,name),
      stem+"-003"
    );

    console.log("PASS: Shared invitation/application numbering");

    assert.equal(
      await allocate("invitation",drafts[0].id,"Changed Name"),
      stem+"-001"
    );

    console.log("PASS: Immutable issued reference");

    assert.equal(
      await allocate("application",apps[1].id,name,true),
      stem+"-004"
    );

    const [rolledBack]=await pool.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM application_display_references WHERE application_id=?",
      [apps[1].id]
    );

    assert.equal(Number(rolledBack[0].n),0);

    assert.equal(
      await allocate("application",apps[1].id,name),
      stem+"-004"
    );

    console.log("PASS: Transaction rollback and sequence recovery");

    const concurrent=await Promise.all([
      allocate("application",apps[2].id,name),
      allocate("application",apps[3].id,name),
      allocate("application",apps[4].id,name),
      allocate("invitation",drafts[2].id,name),
      allocate("invitation",drafts[3].id,name)
    ]);

    assert.deepEqual(
      concurrent.sort(),
      [5,6,7,8,9].map(n=>stem+"-"+String(n).padStart(3,"0"))
    );

    assert.equal(new Set(concurrent).size,5);

    console.log("PASS: Five concurrent unique allocations");

    assert.equal(
      await getDisplayReference(apps[0].id,apps[0].reference),
      stem+"-003"
    );

    assert.equal(
      await resolveApplicationReference(stem+"-003"),
      apps[0].reference
    );

    assert.equal(
      await resolveApplicationReference(apps[0].reference),
      apps[0].reference
    );

    assert.equal(
      await getDisplayReference(apps[7].id,apps[7].reference),
      apps[7].reference
    );

    assert.equal(await resolveApplicationReference(stem+"-001"),null);

    assert.equal(validApplicationReference(stem+"-003"),true);
    assert.equal(validApplicationReference("invalid"),false);

    assert.equal(
      await resolveApplicationReference("UNKNOWN-"+randomUUID()+"-999"),
      null
    );

    console.log("PASS: Alias lookup, legacy fallback and invitation isolation");

    const [registry]=await pool.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM global_display_reference_registry WHERE name_key=?",
      [referenceSequenceKey(name)]
    );

    assert.equal(Number(registry[0].n),9);

    const [counter]=await pool.execute<RowDataPacket[]>(
      "SELECT last_serial FROM application_name_sequences WHERE name_key=?",
      [referenceSequenceKey(name)]
    );

    assert.equal(Number(counter[0].last_serial),9);

    console.log("PASS: Global registry and sequence consistency");

    console.log("ALL DISPLAY REFERENCE INTEGRATION TESTS PASSED");

  }finally{
    await pool.end();
  }
}

main().catch(e=>{
  console.error(e);
  process.exitCode=1;
});
