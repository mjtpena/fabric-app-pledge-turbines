import type { DemoScript } from '@x10/shared/demo';

export const script: DemoScript = {
  title: 'Pledge Turbines: measured workplace sustainability pledges',
  persona: 'demo-lead',
  scenes: [
    {
      id: 'hook',
      say: [
        'At blue hour, twenty-eight sustainability pledges stand as wind turbines across four team ridges.',
        'Tall towers mark the biggest annual baselines, and rotor speed shows who is ahead of their glide path.',
      ],
      run: async (h) => {
        await h.goto('/', 'demo-lead');
        await h.pause(1800);
      },
    },
    {
      id: 'lenses',
      say: [
        'Every pledge is measured in kilograms of CO2 equivalent against a real annual budget.',
        'Switching to the Category lens separates commuting, travel, home energy, cloud compute, and meals.',
        'The Baseline lens highlights where the largest reduction potential sits.',
      ],
      run: async (h) => {
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Category' }));
        await h.pause(1200);
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Baseline' }));
        await h.pause(1200);
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Pace' }));
        await h.pause(800);
      },
    },
    {
      id: 'today-focus',
      say: [
        'The Today panel flags pledges falling more than fifteen percent behind pace, quiet pledges, and factor updates.',
        'Selecting an item flies straight to that turbine and opens its glide-path inspector.',
      ],
      run: async (h) => {
        await h.click(h.page.locator('aside button').first());
        await h.pause(1500);
      },
    },
    {
      id: 'view-as',
      say: [
        'As Sustainability lead you see the whole farm, or switch to Pledger view to focus on personal alerts.',
        'And the List toggle shows the exact same twenty-eight pledges in an accessible table.',
      ],
      run: async (h) => {
        await h.click(h.page.getByRole('radio', { name: 'Pledger' }));
        await h.pause(900);
        await h.click(h.page.getByRole('radio', { name: 'List' }));
        await h.pause(1200);
      },
    },
    {
      id: 'anemometer-carpool',
      say: [
        'In the Anemometer, a pledger logs a commute or shared carpool in two taps.',
        'Each reading uses the emission factor valid on that exact date and splits shared trips by occupants.',
      ],
      run: async (h) => {
        await h.goto('/anemometer', 'demo-sam');
        await h.click(h.page.getByRole('button', { name: /2-person carpool/ }));
        await h.fill(h.page.getByLabel('Carpool trip key (optional)'), 'carpool-demo-01');
        await h.click(h.page.getByRole('button', { name: 'Record reading' }));
        await h.pause(1400);
      },
    },
    {
      id: 'factors',
      say: [
        'The Factor book stores versioned emission factors so mid-year updates never rewrite past logs.',
        'Any pledge spanning a factor change is flagged clearly for review.',
      ],
      run: async (h) => {
        await h.goto('/factors', 'demo-lead');
        await h.pause(1500);
      },
    },
    {
      id: 'yield-report',
      say: [
        'The Yield report rolls up team totals without double-counting carpools and caps offsets at ten percent of baseline.',
        'Built on Microsoft Fabric Apps, Pledge Turbines turns vague climate promises into measurable daily action.',
      ],
      run: async (h) => {
        await h.goto('/yield', 'demo-lead');
        await h.pause(1800);
      },
    },
  ],
};
