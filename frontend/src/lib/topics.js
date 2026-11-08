// Mirrors backend/app/seed_phrases.py TOPICS.
export const TOPICS = {
  greeting: 'Greetings',
  consent: 'Consent',
  vaccines: 'Vaccines',
  side_effects: 'Side effects',
  aftercare: 'Aftercare',
  schedule: 'Schedule',
  history: 'Child history',
  concerns: 'Concerns',
  household: 'Household replies',
  learned: 'Learned',
  general: 'General',
};

export const topicLabel = (key) => TOPICS[key] || TOPICS.general;
