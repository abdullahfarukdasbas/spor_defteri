'use strict';
// Hazır hareket kütüphanesi.
// Tür: w = ağırlık × tekrar (RIR ile), t = süre (saniye, isteğe bağlı ek ağırlık), c = kardiyo (dakika + km)
const GROUPS = ['Göğüs', 'Sırt', 'Omuz', 'Biceps', 'Triceps', 'Ön kol', 'Ön bacak', 'Arka bacak', 'Kalça', 'Baldır', 'Karın', 'Kardiyo', 'Tüm vücut', 'Diğer'];

const LIBRARY = {
  'Göğüs': [
    'Bench Press (Barbell)', 'Bench Press (Dumbbell)', 'Incline Bench Press (Barbell)', 'Incline Bench Press (Dumbbell)',
    'Decline Bench Press (Barbell)', 'Decline Bench Press (Dumbbell)', 'Chest Press (Makine)', 'Incline Chest Press (Makine)',
    'Smith Machine Bench Press', 'Smith Machine Incline Press', 'Dumbbell Fly', 'Incline Dumbbell Fly',
    'Cable Crossover', 'Low-to-High Cable Fly', 'Pec Deck', 'Şınav (Push-up)', 'Chest Dips', 'Dumbbell Pullover',
  ],
  'Sırt': [
    'Deadlift', 'Barfiks (Pull-up)', 'Chin-up', 'Destekli Barfiks (Makine)', 'Lat Pulldown', 'Close-Grip Lat Pulldown',
    'Straight-Arm Pulldown', 'Barbell Row', 'Pendlay Row', 'Tek Kol Dumbbell Row', 'T-Bar Row', 'Seated Cable Row',
    'Chest-Supported Row', 'Machine Row', 'Rack Pull', 'Hiperekstansiyon (Back Extension)', 'Inverted Row',
    'Shrug (Barbell)', 'Shrug (Dumbbell)',
  ],
  'Omuz': [
    'Overhead Press (Barbell)', 'Shoulder Press (Dumbbell)', 'Shoulder Press (Makine)', 'Arnold Press',
    'Lateral Raise (Dumbbell)', 'Lateral Raise (Kablo)', 'Lateral Raise (Makine)', 'Front Raise',
    'Rear Delt Fly (Dumbbell)', 'Reverse Pec Deck', 'Face Pull', 'Upright Row', 'Landmine Press',
  ],
  'Biceps': [
    'Barbell Curl', 'EZ-Bar Curl', 'Dumbbell Curl', 'Hammer Curl', 'Incline Dumbbell Curl', 'Preacher Curl',
    'Cable Curl', 'Bayesian Cable Curl', 'Concentration Curl', 'Spider Curl', 'Machine Curl',
  ],
  'Triceps': [
    'Triceps Pushdown (Halat)', 'Triceps Pushdown (Bar)', 'Overhead Triceps Extension (Kablo)',
    'Overhead Triceps Extension (Dumbbell)', 'Skull Crusher', 'Close-Grip Bench Press', 'Triceps Dips',
    'Bench Dips', 'Triceps Kickback', 'Triceps Extension (Makine)',
  ],
  'Ön kol': ['Wrist Curl', 'Reverse Wrist Curl', 'Reverse Curl', ["Farmer's Walk", 't'], ['Dead Hang', 't']],
  'Ön bacak': [
    'Squat (Barbell)', 'Front Squat', 'Hack Squat', 'Leg Press', 'Smith Machine Squat', 'Goblet Squat',
    'Bulgarian Split Squat', 'Lunge (Dumbbell)', 'Walking Lunge', 'Step-up', 'Leg Extension',
    'Pendulum Squat', 'Belt Squat', 'Sissy Squat',
  ],
  'Arka bacak': [
    'Romanian Deadlift (Barbell)', 'Romanian Deadlift (Dumbbell)', 'Stiff-Leg Deadlift', 'Lying Leg Curl',
    'Seated Leg Curl', 'Good Morning', 'Nordic Curl', 'Glute-Ham Raise',
  ],
  'Kalça': [
    'Hip Thrust (Barbell)', 'Hip Thrust (Makine)', 'Glute Bridge', 'Cable Kickback',
    'Hip Abduction (Makine)', 'Hip Adduction (Makine)', 'Sumo Deadlift',
  ],
  'Baldır': ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise', 'Smith Machine Calf Raise'],
  'Karın': [
    ['Plank', 't'], ['Side Plank', 't'], 'Crunch', 'Cable Crunch', 'Hanging Leg Raise', 'Hanging Knee Raise',
    'Lying Leg Raise', 'Ab Wheel', 'Russian Twist', 'Decline Crunch', 'Crunch (Makine)', 'Dead Bug',
    'Pallof Press', 'Woodchopper (Kablo)',
  ],
  'Kardiyo': [
    ['Koşu Bandı', 'c'], ['Bisiklet', 'c'], ['Eliptik', 'c'], ['Kürek Makinesi', 'c'],
    ['Merdiven Makinesi', 'c'], ['İp Atlama', 'c'], ['Yürüyüş', 'c'],
  ],
  'Tüm vücut': ['Clean', 'Power Clean', 'Clean and Jerk', 'Snatch', 'Kettlebell Swing', 'Thruster', 'Burpee', ['Sled Push', 'c']],
};

const DEFAULT_EXERCISES = Object.entries(LIBRARY).flatMap(([group, items]) =>
  items.map(it => (Array.isArray(it) ? { name: it[0], group, type: it[1] } : { name: it, group, type: 'w' })));

const TYPES = {
  w: { label: 'Ağırlık × tekrar', cols: [['weight', 'kg', 'decimal'], ['reps', 'Tekrar', 'numeric']], rir: true },
  t: { label: 'Süre', cols: [['weight', '+kg', 'decimal'], ['dur', 'Sn', 'numeric']], rir: false },
  c: { label: 'Kardiyo', cols: [['min', 'Dk', 'decimal'], ['dist', 'Km', 'decimal']], rir: false },
};
