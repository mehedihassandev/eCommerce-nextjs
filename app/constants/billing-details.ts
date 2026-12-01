import { IBillingDetailsFormData, IFormField } from '../models/billing-details';

export const formFields: IFormField[] = [
  {
    name: 'country',
    inputType: 'Select',
    placeholder: 'Select Country *',
    options: [
      { label: 'Bangladesh', value: 'bd' },
      { label: 'United States', value: 'us' },
      { label: 'Canada', value: 'ca' },
      { label: 'United Kingdom', value: 'uk' },
      { label: 'Other', value: 'other' },
    ],
  },
  {
    name: 'first_name',
    inputType: 'TextField',
    placeholder: 'First Name *',
  },
  {
    name: 'last_name',
    inputType: 'TextField',
    placeholder: 'Last Name *',
  },
  {
    name: 'address',
    inputType: 'TextField',
    placeholder: 'Enter Your Address *',
  },
  {
    name: 'state',
    inputType: 'TextField',
    placeholder: 'City / State *',
  },
  {
    name: 'zip',
    inputType: 'TextField',
    placeholder: 'Enter Your Zip *',
  },
  {
    name: 'email',
    inputType: 'TextField',
    placeholder: 'Enter Your Email *',
  },
  {
    name: 'phone',
    inputType: 'TextField',
    placeholder: 'Enter Your Phone Number *',
  },
];

export const paymentMethods = [
  { name: 'Credit/Debit Card', icon: '💳', disable: false },
  { name: 'bKash', icon: '🦅', disable: false },
  { name: 'Nagad', icon: '📱', disable: false },
  { name: 'Installment', icon: '📅', disable: true },
  { name: 'DBBL Nexus Card', icon: '🏦', disable: true },
  { name: 'Rocket', icon: '🚀', disable: true },
  { name: 'Cash On Delivery', icon: '💵', disable: false },
];

export const formValues: IBillingDetailsFormData = {
  first_name: '',
  last_name: '',
  address: '',
  state: '',
  zip: '',
  email: '',
  phone: '',
  country: '',
  promo_code: '',
};
