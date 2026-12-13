const uploads = 'https://www.ipc.pt/wp-content/uploads/';
export const sources = {
  food: 'https://www.ipc.pt/acao-social/alimentacao-cantinas-cafetarias/',
  schedule: uploads + '2026/08/Cantina-ISEC_26.27_signed.pdf',
  prices: uploads + '2026/08/Tabela-de-precos-das-cantinas-SAS-UPCoimbra_01.09.2026_signed.pdf',
  allergies: uploads + '2026/09/aler_signed.pdf',
  booking: uploads + '2025/06/Informacao-sobre-a-aquisicao-de-senhas-de-refeicao-nas-cantinas-SASIPC_Plataforma-SASocial-.pdf#page=2',
};
export const meals = {
  almoco: { name: 'Almoço', start: '12:00', end: '14:30', reserve: '11:00' },
  jantar: { name: 'Jantar', start: '19:00', end: '21:30', reserve: '16:00' },
};
export const calendar = {
  from: '2026-09-07', to: '2027-07-30',
  closed: [
    ['2026-10-05'], ['2026-12-01'], ['2026-12-08'],
    ['2026-12-21', '2027-01-03'], ['2027-02-09'],
    ['2027-03-26', '2027-03-29'], ['2027-05-27'], ['2027-06-10'],
    ['2027-07-26', '2027-07-30'],
  ],
};
export const prices = [
  ['Estudantes', '2,40 €'],
  ['Funcionários da UPCoimbra e dos SAS', '4,90 €'],
  ['Estudantes e investigadores externos em investigação na UPCoimbra', '4,90 €'],
  ['Outros utilizadores', '7,00 €'],
];
