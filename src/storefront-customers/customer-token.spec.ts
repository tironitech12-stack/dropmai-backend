import { signCustomerToken, verifyCustomerToken } from './customer-token';
import { decodeSession } from '../auth/auth.util';

describe('customer token', () => {
  it('round-trips', () => {
    expect(verifyCustomerToken(signCustomerToken({ cid: 'c1', sid: 's1' }))).toEqual({ cid: 'c1', sid: 's1' });
  });
  it('rejects tampering and garbage', () => {
    const t = signCustomerToken({ cid: 'c1', sid: 's1' });
    expect(verifyCustomerToken(t.slice(0, -2) + 'xx')).toBeNull();
    expect(verifyCustomerToken('dc1.a.b')).toBeNull();
    expect(verifyCustomerToken(undefined)).toBeNull();
  });
  it('is never accepted as a seller session', () => {
    expect(decodeSession(signCustomerToken({ cid: 'c1', sid: 's1' }))).toBeNull();
  });
});
