/**
 * Les tests vident la base à chaque test : ils n'utilisent jamais DATABASE_URL,
 * seulement TEST_DATABASE_URL, et refusent une base dont le nom ne contient pas « test ».
 */
export function testDatabaseUrl() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL manquant (ex. postgresql://benevo:benevo@localhost:5432/benevo_test).',
    );
  }
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!/test/i.test(name)) {
    throw new Error(`Base « ${name} » refusée : son nom doit contenir « test ».`);
  }
  return url;
}
