import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { route } from '../lib/http.ts'
import { HOME, defaults, setting, settingSchemas, type Settings } from '../lib/settings.ts'
/* A section added to the program later shows up at the end, so an old saved order never hides it. */
const home = async (): Promise<Settings['home']> => { const h = await setting('home'), known = h.sections.filter((s) => HOME.includes(s.key)); return { ...h, sections: [...known, ...defaults.home.sections.filter((d) => !known.some((s) => s.key === d.key))] } }
route('get', '/home', { summary: 'Headline, sections and phone numbers of the homepage', access: 'public', async handler() { const h = await home(); return { ...h, sections: h.sections.filter((s) => s.on).map(({ key, title }) => ({ key, title })) } } })
route('get', '/admin/home', { tag: 'admin homepage', summary: 'The homepage as staff set it up', access: 'banners.write', handler: home })
route('put', '/admin/home', { tag: 'admin homepage', summary: 'Change the headline, the order and names of sections, and the phone numbers', access: 'banners.write', body: settingSchemas.home, async handler({ req, body }) { await db.setting.upsert({ where: { key: 'home' }, create: { key: 'home', value: body }, update: { value: body } }); await audit(req, 'home.update', 'Setting', 'home', { on: body.sections.filter((s) => s.on).map((s) => s.key) }) } })
